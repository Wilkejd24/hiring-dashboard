"use client";

// The dialogs that ⋯ More opens about the whole record: its panels, Archive and Delete.

import { ArchiveDialog, DeleteDialog } from "../../archive-controls";
import { PanelDialog } from "@/components/controls/more-menu";
import type { ProfileActionsProps } from "./profile-actions-props";

export function ProfileRecordDialogs({
  p,
  panel,
  setPanel,
  archive,
  setArchive,
  remove,
  setRemove,
  backToMore,
}: {
  p: ProfileActionsProps;
  panel: "records" | "links" | "other" | null;
  setPanel: (value: null) => void;
  archive: boolean;
  setArchive: (open: boolean) => void;
  remove: boolean;
  setRemove: (open: boolean) => void;
  backToMore: () => void;
}) {
  return (
    <>
      <PanelDialog open={panel === "records"} onClose={() => {
          setPanel(null);
          backToMore();
        }} title="Records and legal hold" testId="records-dialog">
        {p.recordsPanel}
      </PanelDialog>
      <PanelDialog open={panel === "links"} onClose={() => {
          setPanel(null);
          backToMore();
        }} title="Committee links" testId="links-dialog">
        {p.linksPanel}
      </PanelDialog>
      <PanelDialog open={panel === "other"} onClose={() => {
          setPanel(null);
          backToMore();
        }} title="Other applications" testId="other-applications">
        {p.otherPanel}
      </PanelDialog>
      {p.can.archive ? (
        <ArchiveDialog open={archive} onClose={() => {
          setArchive(false);
          backToMore();
        }} applicationId={p.applicationId} name={p.name} applicationCount={p.applicationCount} />
      ) : null}
      {p.can.delete ? (
        <DeleteDialog
          open={remove}
          onClose={() => {
            setRemove(false);
            backToMore();
          }}
          applicationId={p.applicationId}
          roleId={p.roleId}
          name={p.name}
          applicationCount={p.applicationCount}
        />
      ) : null}
    </>
  );
}
