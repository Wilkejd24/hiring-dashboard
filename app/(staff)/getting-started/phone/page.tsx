import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "@/components/controls/link";
import { STAFF_APP_NAME, StaffIcon } from "@/components/icons/staff-icon";
import { staffBaseUrl } from "@/data/core/addresses";
import { requireStaffSession } from "@/data/identity/session";
import { phoneDoneAction, phoneSkippedAction } from "../actions";
import { darkButton, quietButton } from "@/components/getting-started/looks";
import { PhoneSteps } from "./phone-steps";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Put the portal on your phone" };

/** Story 19.10: an icon on the phone, and signing in without a password. The person says when it is done. */
export default async function PhonePage() {
  await requireStaffSession();
  const sent = await headers();
  return (
    <section className="mx-auto flex w-full max-w-[560px] flex-col gap-4">
      <div>
        <Link href="/getting-started" className="inline-flex min-h-11 items-center text-sm font-semibold text-text-muted">
          Getting started
        </Link>
        <h1>Put the portal on your phone</h1>
      </div>
      <div className="flex items-center gap-3.5" data-testid="phone-icon">
        <StaffIcon size={60} />
        <p className="text-base">
          This is the icon you’ll get. It’s called <strong>{STAFF_APP_NAME}</strong>.
        </p>
      </div>
      <PhoneSteps android={/android/i.test(sent.get("user-agent") ?? "")} address={staffBaseUrl()} />
      <p className="text-base">
        <strong>There is no password.</strong> After a week away, and the first time you open the icon, type your church email and then the 6-digit code we send you.
      </p>
      <form action={phoneDoneAction}>
        <button type="submit" className={`${darkButton} min-h-12 w-full`}>
          It’s on my phone
        </button>
      </form>
      <form action={phoneSkippedAction} className="-mt-2 text-center">
        <button type="submit" className={quietButton}>
          Skip this step
        </button>
      </form>
    </section>
  );
}
