// The Overview tab: what a reviewer reads first, the properties panel, then writeup and committee.

import type { ApplicationProfile } from "@/data/access/candidates";
import { aiDraftAvailable } from "@/data/access/writeups";
import { can } from "@/data/identity/permissions";
import { AnswersCard } from "./answers-card";
import { CommitteeCard } from "./committee-card";
import { InterviewsCard } from "./interviews-card";
import type { Candidate } from "@/components/candidate/move-wording";
import { NotesCard } from "./notes-card";
import { OnboardingSection } from "./onboarding-section";
import { OverviewAssessments } from "../../overview-assessments";
import { OverviewDocument } from "@/components/files/overview-document";
import type { ProfileData } from "./profile-reads";
import { PropertiesCard } from "./properties-card";
import { GatedSection } from "./show-all-sections";
import { WriteupCard } from "./writeup-card";

type Who = Parameters<typeof can>[0];

export function OverviewTab({
  app,
  who,
  currentUserId,
  now,
  documents,
  interviews,
  scorecards,
  onboardingView,
  sends,
  moves,
  first,
  stageText,
  candidate,
  stageIndex,
  tabHref,
}: {
  app: ApplicationProfile;
  who: Who;
  currentUserId: string;
  now: Date;
  documents: ProfileData["documents"];
  interviews: ProfileData["interviews"];
  scorecards: ProfileData["scorecards"];
  onboardingView: ProfileData["onboardingView"];
  sends: boolean;
  moves: boolean;
  first: string;
  stageText: string;
  candidate: Candidate;
  stageIndex: number;
  tabHref: (target: string) => string;
}) {
  const stageCount = app.roleStages.length;
  // E07-REQ-27..30: a section shows once the stage reaches it, or when it holds data (an ended application shows what holds data).
  const showWriteup = stageIndex !== 0 || app.writeup !== null;
  const showCommittee = (stageIndex > 0 && stageIndex >= stageCount - 4) || app.committeeFeedback.length > 0 || app.votes.entries.length > 0;
  const writeupCard = (
    <WriteupCard
      applicationId={app.id}
      writeup={app.writeup}
      canWrite={can(who, "writeup.manage") && !app.archived}
      aiAvailable={aiDraftAvailable() && can(who, "writeup.manage") && !app.archived}
    />
  );
  const committeeCard = (
    <CommitteeCard
      applicationId={app.id}
      feedback={app.committeeFeedback}
      votes={app.votes}
      outcome={app.outcome}
      canFeedback={can(who, "committee_feedback.manage") && !app.archived}
      canVote={can(who, "vote.record") && !app.archived}
      canMove={moves}
      candidate={candidate}
      stages={app.roleStages}
      currentStageId={app.stage.stageId}
    />
  );

  return (
    <div className="flex flex-col gap-4 min-[1100px]:grid min-[1100px]:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] min-[1100px]:items-start min-[1100px]:gap-5">
      <div className="flex flex-col gap-4 min-[1100px]:col-start-1 min-[1100px]:row-span-2 min-[1100px]:row-start-1 min-[1280px]:row-span-1">
        <OverviewAssessments results={app.assessments} applicantName={app.person.name} />
        <OverviewDocument
          applicationId={app.id}
          documents={documents.filter((d) => !d.questionnaire)}
          applicantName={app.person.name}
          canManage={can(who, "document.manage") && !app.archived}
        />
        <AnswersCard formAnswers={app.formAnswers} steps={app.steps} testId="overview-answers" />
        <InterviewsCard
          view={interviews}
          scorecards={scorecards}
          offerActions={sends && !app.archived ? { applicationId: app.id, candidateName: app.person.name, hasEmail: Boolean(app.person.email), stageName: stageText } : null}
        />
        <NotesCard
          currentUserId={currentUserId}
          people={app.mentionable}
          notes={app.notes}
          canWrite={can(who, "note.write_own") && !app.archived}
          limit={3}
          allHref={tabHref("activity")}
        />
      </div>
      {/* Properties (E10-REQ-0703): its own column, so nothing scrolls under the sticky panel. */}
      <div className="flex flex-col gap-4 min-[1100px]:col-start-2 min-[1100px]:row-start-1 min-[1280px]:row-span-2 min-[1280px]:self-stretch">
        <PropertiesCard app={app} now={now} />
      </div>
      <div className="flex flex-col gap-4 empty:hidden min-[1100px]:col-start-2 min-[1100px]:row-start-2 min-[1280px]:col-start-1">
        {onboardingView ? <OnboardingSection view={onboardingView} applicationId={app.id} firstName={first} /> : null}
        <GatedSection show={showWriteup}>{writeupCard}</GatedSection>
        <GatedSection show={showCommittee}>{committeeCard}</GatedSection>
      </div>
    </div>
  );
}
