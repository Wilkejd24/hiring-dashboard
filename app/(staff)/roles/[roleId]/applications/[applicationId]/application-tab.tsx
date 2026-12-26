// The Application tab: details, documents, answers and the hiring steps.

import type { ApplicationProfile } from "@/data/access/candidates";
import { can } from "@/data/identity/permissions";
import { AnswersCard } from "./answers-card";
import { AssessmentsCard } from "./assessments-card";
import { DetailsCard } from "./details-card";
import { DocumentsCard } from "./documents-card";
import type { ProfileData } from "./profile-reads";
import { StepsCard } from "../../steps-card";

type Who = Parameters<typeof can>[0];

export function ApplicationTab({
  app,
  who,
  manages,
  first,
  documents,
  removedFiles,
  resumeUploadFailed,
}: {
  app: ApplicationProfile;
  who: Who;
  manages: boolean;
  first: string;
  documents: ProfileData["documents"];
  removedFiles: ProfileData["removedFiles"];
  resumeUploadFailed: boolean;
}) {
  return (
    <div className="flex flex-col gap-4 min-[760px]:grid min-[760px]:grid-cols-2 min-[760px]:items-start min-[760px]:gap-5">
      <div className="flex flex-col gap-4">
          <DetailsCard app={app} manages={manages} />
          <DocumentsCard
            applicationId={app.id}
            applicantName={app.person.name}
            documents={documents}
            removed={removedFiles}
            canManage={can(who, "document.manage") && !app.archived}
            resumeUploadFailed={resumeUploadFailed}
          />
          <AnswersCard formAnswers={app.formAnswers} testId="application-answers" />
        </div>
        <div className="flex flex-col gap-4">
          {app.steps.length > 0 || app.assessments.length > 0 || (can(who, "candidate_step.manage") && !app.archived) ? (
            <StepsCard
              applicationId={app.id}
              roleId={app.role.id}
              steps={app.steps}
              assessmentsPanel={
                <AssessmentsCard
                  applicationId={app.id}
                  results={app.assessments}
                  canManage={can(who, "candidate_step.manage") && !app.archived}
                  firstName={first}
                />
              }
              canManage={can(who, "candidate_step.manage") && !app.archived}
              hasEmail={Boolean(app.person.email)}
              closed={app.outcome !== null}
              firstName={first}
            />
          ) : null}
        </div>
      </div>
  );
}
