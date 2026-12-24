import type { Metadata } from "next";
import { Callout } from "@/app/ui/callout";
import { Card } from "@/app/ui/card";
import { EmptyState } from "@/app/ui/empty-state";
import { Megaphone } from "@/app/ui/icons";
import { listMyJobs } from "@/src/access/communication-answers";
import { listMyRequests } from "@/src/access/communication-requests";
import { Refused } from "../../refused";
import { SavedMessage } from "../../roles/ui";
import { load, one } from "../load";
import { AskButton } from "./ask-button";
import { Jobs } from "./jobs";
import { MyList } from "./my-list";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "My requests · Communications" };

/** Story 22.3: what the signed-in person has asked for, and what became of each. */
export default async function MyRequestsPage({ searchParams }: { searchParams: Promise<{ sent?: string | string[]; saved?: string | string[] }> }) {
  const query = await searchParams;
  const found = await load((actor) => listMyRequests(actor));
  if (!found) return <Refused />;
  const requests = found.data;
  const work = await load((actor) => listMyJobs(actor));

  return (
    <section className="mx-auto flex w-full max-w-[640px] flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <h1>My requests</h1>
        {requests.length > 0 ? (
          <div className="flex max-[759px]:w-full">
            <AskButton />
          </div>
        ) : null}
      </header>

      {one(query.sent) === "1" ? (
        <Callout tone="success" title="Sent" role="status">
          You’ll see the answer here and on your Home page.
        </Callout>
      ) : one(query.saved) === "1" ? (
        <Callout tone="success" title="Saved" role="status" />
      ) : null}

      {/* Story 22.6: what they were given to make, such as a sign-up. */}
      {work ? <Jobs title="Yours to make" work={work.data} /> : null}
      {requests.length === 0 ? (
        <Card>
          <EmptyState icon={<Megaphone size={24} />} title="You haven’t asked for anything yet" hint="One form for telling people, a design, a sign-up or a video. It asks only about what you need." action={<AskButton />} />
        </Card>
      ) : (
        <MyList requests={requests} />
      )}
      <SavedMessage />
    </section>
  );
}
