import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { APPLICANT_COOKIE, getApplicantPage } from "@/src/access/applicant";
import { HIRING_PROCESS } from "@/src/hiring/model";
import { formatDay } from "../../(staff)/format";
import { ExpiredContent } from "./expired-content";

export const dynamic = "force-dynamic";

export const metadata = { title: "Your application · Christ Community Church", robots: { index: false, follow: false } };

/**
 * The applicant's own page (E04-REQ-17, 20, 21): the one application the
 * `hd_applicant` cookie's link opens (INV-8): its role, the hiring process,
 * when it was sent and the names of the applicant's own documents. Never a
 * stage, rating, note, history entry or staff name. A closed application says
 * so with no reason. With no cookie it shows the "link again" form; a cookie
 * whose link no longer works goes through `/my/forget` (cleared) to `/my/expired`.
 */
export default async function MyPage() {
  const token = (await cookies()).get(APPLICANT_COOKIE)?.value;
  const ip = (await headers()).get("cf-connecting-ip")?.trim() || null;
  const page = await getApplicantPage(token, { ip });
  // A cookie whose link no longer works is removed, so later visits are not refused and recorded again.
  if (page.state === "refused") redirect("/my/forget");
  if (page.state !== "ok") return <ExpiredContent reason="none" />;
  const { view } = page;

  return (
    <article className="flex flex-col gap-6" data-testid="applicant-page">
      <div>
        <p className="eyebrow">Your application</p>
        <h1 className="break-words text-3xl" data-testid="applicant-role">
          {view.roleTitle}
        </h1>
        <p className="mt-2 tabular-nums" data-testid="applicant-submitted">
          Sent <time dateTime={view.submittedAt.toISOString()}>{formatDay(view.submittedAt)}</time>
        </p>
      </div>

      {view.closed ? (
        <p className="rounded-lg border border-l-4 border-alabaster border-l-espresso bg-white p-5 font-semibold" data-testid="applicant-closed">
          This application is closed.
        </p>
      ) : null}

      <section className="rounded-lg border border-alabaster bg-white p-5" aria-labelledby="documents-title" data-testid="applicant-documents">
        <h2 id="documents-title" className="text-xl">
          What you sent
        </h2>
        {view.documents.length === 0 ? (
          <p className="mt-2">No files.</p>
        ) : (
          <ul className="mt-3 flex list-none flex-col gap-2 p-0">
            {view.documents.map((d, i) => (
              <li key={i} className="break-words">
                {d.name}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-lg border border-alabaster bg-white p-5" data-testid="applicant-process" aria-labelledby="process-title">
        <h2 id="process-title" className="text-xl">
          The hiring process
        </h2>
        <ol className="mt-3 flex list-none flex-col gap-3 p-0">
          {HIRING_PROCESS.map((step, i) => (
            <li key={step.title} className="grid grid-cols-[2rem_1fr] gap-2">
              <span
                aria-hidden="true"
                className="flex size-7 items-center justify-center rounded-full bg-alabaster text-sm font-semibold tabular-nums text-espresso"
              >
                {i + 1}
              </span>
              <span>
                <b>{step.title}.</b> {step.detail}
              </span>
            </li>
          ))}
        </ol>
      </section>

      <p className="text-sm text-[#6d6a66]">This page is personal. Don&apos;t share its link.</p>
    </article>
  );
}
