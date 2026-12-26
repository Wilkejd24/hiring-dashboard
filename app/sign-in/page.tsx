import type { Metadata, Viewport } from "next";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { publicHref } from "@/data/core/addresses";
import { getStaffSession } from "@/data/identity/session";
import { askedAddress, safeNext, SIGN_IN_LINK_REFUSED } from "@/data/identity/sign-in";
import { SIGN_IN_REQUEST_COOKIE } from "@/data/identity/sign-in-code";
import Link from "@/components/controls/link";
import { StaffIcon, staffAppMetadata } from "@/components/icons/staff-icon";
import { SignInPanel } from "./sign-in-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { ...staffAppMetadata, title: "Sign in to the staff portal" };

/** Story 19.21: always light, so the phone's bars take the page's own Porcelain. */
export const viewport: Viewport = { viewportFit: "cover", themeColor: "#F7F2EB" };

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[]; next?: string | string[] }>;
}) {
  const { error, next } = await searchParams;
  // A refused link must say so even to someone still signed in (E01-REQ-04). After a right code the form itself moves on
  // (`next-action` is a server action's answer), so the address in `next` is opened once.
  if (!error && !(await headers()).has("next-action") && (await getStaffSession())) redirect(safeNext(next));

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-4 pt-[max(3rem,env(safe-area-inset-top))] pb-[max(3rem,env(safe-area-inset-bottom))]">
      <div className="flex flex-col gap-5 rounded-(--radius-lg) border border-border bg-surface p-8 shadow-card max-[759px]:p-6">
        <SignInPanel
          next={safeNext(next)}
          refused={error ? SIGN_IN_LINK_REFUSED : null}
          asked={error ? null : askedAddress((await cookies()).get(SIGN_IN_REQUEST_COOKIE)?.value)}
          icon={<StaffIcon size={56} />}
        />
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
