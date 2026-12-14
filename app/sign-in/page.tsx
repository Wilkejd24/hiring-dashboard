import { redirect } from "next/navigation";
import { getStaffSession } from "@/src/identity/session";
import { SIGN_IN_LINK_REFUSED } from "@/src/identity/sign-in";
import { SignInForm } from "./sign-in-form";

export const dynamic = "force-dynamic";

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[] }>;
}) {
  const { error } = await searchParams;
  // A refused link must say so even to someone still signed in (E01-REQ-04).
  if (!error && (await getStaffSession())) redirect("/");

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-6 px-6 py-12">
      <p className="eyebrow">Christ Community Church</p>
      <h1 className="text-3xl">Hiring dashboard</h1>
      <h2 className="text-2xl">Sign in</h2>
      {error ? (
        <p role="alert" className="rounded-md border border-clay bg-white px-4 py-3 text-base">
          {SIGN_IN_LINK_REFUSED}
        </p>
      ) : (
        <p className="text-base">Enter your church email address and we will email you a link to sign in.</p>
      )}
      <SignInForm />
    </main>
  );
}
