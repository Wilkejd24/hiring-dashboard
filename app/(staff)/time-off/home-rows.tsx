import type { TimeOffHome } from "@/data/access/time-off-views";
import { AnswerRow } from "./answer-row";
import { CancelledRow } from "./cancelled-row";
import { RequestOthers } from "./request-others";
import { RequestRow } from "./request-row";

/** Epic 24: what waits for this person, then what was cancelled and their own answers, as rows of "Needs you today". */
export const timeOffRows = ({ toAnswer, cancelled, news, today }: TimeOffHome): React.ReactElement[] => [
  ...toAnswer.map((r) => (
    <RequestRow key={r.id} r={r} today={today}>
      {r.old ? null : <RequestOthers r={r} today={today} />}
    </RequestRow>
  )),
  ...cancelled.map((r) => <CancelledRow key={r.id} r={r} today={today} />),
  ...news.map((r) => <AnswerRow key={r.id} r={r} today={today} />),
];
