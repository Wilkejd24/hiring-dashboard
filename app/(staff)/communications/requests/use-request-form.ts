"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Spot } from "@/data/communications/attachment-kinds";
import type { ShownAttachment } from "@/data/communications/attachment-model";
import type { RequestInput } from "@/data/communications/model";
import type { Answers } from "@/data/communications/request";
import { useChanged, useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { useSave } from "@/components/forms/use-save";
import { changeRequestAction, sendRequestAction } from "./actions";
import type { Change } from "./ask-fields";
import { useAttachments } from "./attach/use-attachments";

const noChange = () => () => {};

type Given = {
  start: RequestInput;
  editing?: { id: string; stamp: string };
  attached?: ShownAttachment[];
  /** Whoever handles requests lands on the request they added. */
  handles: boolean;
  /** The spots on screen: what is in any other is not sent. */
  spotsFor: (answers: Answers) => readonly Spot[];
};

/** Picking the one kind a new request starts with, or changing it, is nothing to lose yet (story 22.16). */
const worthKeeping = (value: RequestInput): RequestInput =>
  value.answers.needs.length > 1 ? value : { ...value, answers: { ...value.answers, needs: [], first: undefined } };

/** What is typed into the request form, and sending it. */
export function useRequestForm({ start, editing, attached, handles, spotsFor }: Given) {
  const router = useRouter();
  const [value, setValue] = useState(start);
  const { save, pending, error, fixed } = useSave();
  const attachments = useAttachments(attached);
  useUnsavedGuard(useChanged([editing ? value : worthKeeping(value), attachments.holds]) && !pending, editing ? "Discard your changes to this request?" : "Discard this unsaved request?");
  const [tries, setTries] = useState(0);
  const form = useRef<HTMLFormElement>(null);
  const set = <K extends keyof RequestInput>(key: K, v: RequestInput[K]) => {
    fixed(key, ...(key === "when" ? ["date"] : []));
    setValue((was) => ({ ...was, [key]: v }));
  };
  const answer: Change = (key, change) => {
    fixed(key);
    setValue((was) => ({ ...was, answers: { ...was.answers, ...change(was.answers) } }));
  };
  const answers: Answers = { ...value.answers, when: value.when };
  // Until the page is live a press would send the form the browser's own way and lose it.
  const live = useSyncExternalStore(noChange, () => true, () => false);

  // The form can be long: go to the first thing to put right.
  const failed = error !== null;
  useEffect(() => {
    if (failed && tries > 0) form.current?.querySelector('[role="alert"]')?.scrollIntoView({ block: "center" });
  }, [failed, tries]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setTries((n) => n + 1);
    const attached = attachments.collect(spotsFor(answers));
    if (!attached) return;
    const input = { ...value, attachments: attached };
    if (editing) save(() => changeRequestAction(editing.id, editing.stamp, input), null, () => router.push("/communications/requests?saved=1"));
    else save(() => sendRequestAction(input), null, (data) => router.push(handles ? `/communications/requests/${data.id}` : "/communications/requests?sent=1"));
  }

  return { value, set, answer, answers, attachments, error, fields: (error?.fields ?? {}) as Record<string, string>, pending, live, form, submit };
}
