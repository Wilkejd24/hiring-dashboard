import { churchDate } from "@/data/core/church-date";
import { readDeadlines } from "@/data/communications/deadlines";
import { noticeFor, readAnswers, type Answers } from "@/data/communications/request";
import { listNewRequests } from "@/data/communications/request-queries";
import { answerBy, read } from "./communications-requests";
import type { Actor } from "./index";

/** Story 22.3: what waits for whoever answers requests. */

export type WaitingRequest = {
  id: string;
  asker: string;
  what: string;
  date: string | null;
  answers: Answers;
  /** `changed`: something changed after a yes. `asker`: we asked them something and wait for them. */
  turn: "answer" | "changed" | "asker";
  answerBy: string;
  /** Something is asked for sooner than the time it takes. */
  short: boolean;
};

export async function listWaitingRequests(actor: Actor | null, now: Date = new Date()): Promise<{ today: string; requests: WaitingRequest[] }> {
  return read<{ today: string; requests: WaitingRequest[] }>(
    actor,
    "communications.manage",
    "communication_request.waiting_listed",
    (r) => r.requests.length,
    async (tx) => {
      const today = churchDate(now);
      const requests = (await listNewRequests(tx)).map(({ request: r, asker }): WaitingRequest => {
        const answers = readAnswers(r.answers, r.onDate);
        const asked = churchDate(r.createdAt);
        return {
          id: r.id,
          asker,
          what: r.what,
          date: r.onDate,
          answers,
          turn: r.state !== "new" ? "changed" : r.waitingOn === "asker" ? "asker" : "answer",
          answerBy: answerBy(r),
          short: answers.needs.some((n) => noticeFor(n, answers, r.onDate, asked, readDeadlines(r.deadlines))?.late),
        };
      });
      // Theirs to answer sinks under ours.
      return { today, requests: requests.sort((x, y) => Number(x.turn === "asker") - Number(y.turn === "asker")) };
    },
  );
}
