"use client";

import { useRef, useState } from "react";
import { SPOTS, type Spot } from "@/data/communications/attachment-kinds";
import { BAD_LINK, cleanLink, PER_SPOT, SPOT_FULL, type AttachmentsInput, type ShownAttachment } from "@/data/communications/attachment-model";
import { discardUploadAction } from "../actions";
import { fileDraft, fromShown, inputOf, linkDraft, type Draft } from "./drafts";
import { sendFile } from "./send-file";

/** Story 22.13: what is in the spots of a form being filled in. A file goes up as soon as it is picked, one at a time. */
export function useAttachments(start: ShownAttachment[] = []) {
  const [drafts, setDrafts] = useState<Draft[]>(() => start.map(fromShown));
  const [removed, setRemoved] = useState<string[]>([]);
  /** An address typed and not yet added: it is sent all the same. */
  const [typed, setTyped] = useState<Record<Spot, string>>({ inspiration: "", extra: "", print: "" });
  const [problems, setProblems] = useState<Partial<Record<Spot, string>>>({});
  const queue = useRef(Promise.resolve());
  /** Taken out while still going up. */
  const dropped = useRef(new Set<string>());

  const say = (spot: Spot, problem: string) => setProblems((was) => ({ ...was, [spot]: problem }));
  const change = (key: string, to: Partial<Draft>) => setDrafts((was) => was.map((d) => (d.key === key ? { ...d, ...to } : d)));
  const count = (spot: Spot) => drafts.filter((d) => d.spot === spot && !(d.state === "failed" && !d.file)).length;

  function send(draft: Draft, file: File) {
    queue.current = queue.current.then(async () => {
      if (dropped.current.has(draft.key)) return;
      const sent = await sendFile(draft.spot, file);
      if (dropped.current.has(draft.key)) {
        if (sent.ok) void discardUploadAction(sent.id);
      } else if (sent.ok) change(draft.key, { id: sent.id, name: sent.name, mediaType: sent.mediaType, hasSmall: sent.hasSmall, state: "ready", file: undefined, problem: undefined });
      else change(draft.key, { state: "failed", problem: sent.problem, file: sent.again ? file : undefined });
    });
  }

  function addFiles(spot: Spot, files: File[]) {
    const room = Math.max(0, PER_SPOT - count(spot));
    say(spot, files.length > room ? SPOT_FULL : "");
    const added = files.slice(0, room).map((file) => fileDraft(spot, file));
    setDrafts((was) => [...was, ...added]);
    for (const draft of added) send(draft, draft.file!);
  }

  function retry(draft: Draft) {
    if (!draft.file) return;
    change(draft.key, { state: "sending", problem: undefined });
    send(draft, draft.file);
  }

  function addLink(spot: Spot) {
    const link = cleanLink(typed[spot]);
    if (!link) return say(spot, BAD_LINK);
    if (count(spot) >= PER_SPOT) return say(spot, SPOT_FULL);
    say(spot, "");
    setDrafts((was) => [...was, linkDraft(spot, link)]);
    setTyped((was) => ({ ...was, [spot]: "" }));
  }

  function remove(draft: Draft) {
    dropped.current.add(draft.key);
    say(draft.spot, "");
    if (draft.there) setRemoved((was) => [...was, draft.id!]);
    else if (draft.id) void discardUploadAction(draft.id);
    setDrafts((was) => was.filter((d) => d.key !== draft.key));
  }

  /** What to send from the spots on screen, or null with the trouble said where it is. */
  function collect(spots: readonly Spot[] = SPOTS): AttachmentsInput | null {
    const waiting: Draft[] = [];
    let fine = true;
    for (const spot of spots) {
      if (drafts.some((d) => d.spot === spot && d.state !== "ready")) {
        say(spot, "Try again or remove the file that didn’t go up.");
        fine = false;
      }
      if (!typed[spot].trim()) continue;
      const link = cleanLink(typed[spot]);
      if (link && count(spot) < PER_SPOT) waiting.push(linkDraft(spot, link));
      else {
        say(spot, link ? SPOT_FULL : BAD_LINK);
        fine = false;
      }
    }
    return fine ? { items: [...drafts.filter((d) => d.state === "ready"), ...waiting].map(inputOf), removed } : null;
  }

  return {
    drafts,
    problems,
    typed,
    uploading: drafts.some((d) => d.state === "sending"),
    /** For the unsaved-work guard: everything a person put in or took out. */
    holds: { drafts: drafts.map((d) => [d.key, d.note]), removed, typed },
    type: (spot: Spot, value: string) => {
      say(spot, "");
      setTyped((was) => ({ ...was, [spot]: value }));
    },
    note: (draft: Draft, note: string) => change(draft.key, { note }),
    addFiles,
    addLink,
    retry,
    remove,
    collect,
  };
}

export type Attachments = ReturnType<typeof useAttachments>;
