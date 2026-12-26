import { cookies, headers } from "next/headers";
import { APPLICANT_COOKIE } from "@/data/access/applicant";
import { getPickTimes } from "@/data/access/interview-pick-times";
import { PickTimeForm } from "./pick-time-form";

/**
 * Epic 14, story 14.5 (E14-REQ-42): the offered interviews of the cookie's application, each with its
 * times read live. Nothing here when no interview is offered.
 */
export async function PickTime() {
  const token = (await cookies()).get(APPLICANT_COOKIE)?.value;
  const ip = (await headers()).get("cf-connecting-ip")?.trim() || null;
  const page = await getPickTimes(token, { ip });
  if (page.state !== "ok") return null;
  return (
    <div className="flex flex-col gap-6" data-testid="pick-time-list">
      {page.offers.map((offer) => (
        <PickTimeForm key={`${offer.id}-${offer.noneWorkSent}-${offer.requested?.startsAt ?? ""}`} offer={offer} />
      ))}
    </div>
  );
}
