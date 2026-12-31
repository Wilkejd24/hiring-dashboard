import type { Spot } from "@/data/communications/attachment-kinds";
import { shownLink, type ShownAttachment } from "@/data/communications/attachment-model";
import { listAttachments } from "@/data/communications/attachments";
import { askerName, type RequestRow } from "@/data/communications/request-queries";
import { monthDay } from "@/data/communications/days";
import { churchDate } from "@/data/core/church-date";
import type { Tx } from "@/data/platform/db";
import type { RequestViewer } from "./request-viewer";
import type { UserActor } from "./index";

/** Story 22.13: a request's attachments as one person sees them. The caller has decided they may see the request. */
export async function shownAttachmentsTx(tx: Tx, a: UserActor, viewer: RequestViewer, request: RequestRow): Promise<ShownAttachment[]> {
  const rows = (await listAttachments(tx, [request.id])).filter((r) => r.spot !== "print" || viewer.printFile);
  const names = new Map<string, string>();
  for (const by of new Set(rows.map((r) => r.addedBy))) names.set(by, by === a.userId ? "you" : await askerName(tx, by));
  const sentOn = churchDate(request.createdAt);
  // After "not this time" they can only be opened.
  const closed = request.state === "declined";
  return rows.map((r) => {
    const day = churchDate(r.createdAt);
    return {
      id: r.id,
      spot: r.spot as Spot,
      name: r.link ? shownLink(r.link) : r.name,
      link: r.link,
      note: r.note,
      mediaType: r.mediaType,
      hasSmall: r.thumbnailKey !== null,
      added: day > sentOn ? `Added by ${names.get(r.addedBy)} ${monthDay(day)}` : "",
      canRemove: !closed && (viewer.canManage || (viewer.mine && r.addedBy === a.userId)),
    };
  });
}

