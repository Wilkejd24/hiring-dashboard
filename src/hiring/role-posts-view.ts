import { applyLink } from "./board-links";
import {
  composeBulletin,
  composeEmail,
  composeExtra,
  composeFacebook,
  composeInstagram,
  composeLinkedin,
  howToApply,
  kitMarkdown,
  type ComposeFields,
  type PostEdits,
  type PostPiece,
  type WrittenPiece,
  type WrittenPosts,
} from "./role-posts-model";
import { listingsAddress, shortPost, type ShortPostFields, type ShortPostKey } from "./short-posts";

/**
 * The text each piece on the boards page shows: a person's own edit, else what
 * the AI wrote for the job page as it is now, else the text built by code.
 */

export type PieceView = {
  text: string;
  /** Written by AI (and not since edited). */
  written: boolean;
  edited: boolean;
  /** Edited (or asked for) before the job page last changed. */
  stale: boolean;
};

export type PostsView = {
  kit: PieceView;
  summary: PieceView | null;
  titleSuggestion: string | null;
  facebook: PieceView;
  instagram: PieceView;
  linkedin: PieceView;
  email: PieceView;
  bulletin: PieceView;
  extra: (PieceView & { request: string }) | null;
};

export type ViewInput = {
  origin: string;
  roleId: string;
  description: string;
  fields: ShortPostFields;
  hash: string;
  written: WrittenPosts | null;
  writtenHash: string | null;
  edits: PostEdits;
};

export function postsView(v: ViewInput): PostsView {
  const current = v.written && v.writtenHash === v.hash ? v.written : null;
  const base = v.origin.replace(/\/+$/, "");
  const { title, church, location, employmentType: jobType, pay, applyBy } = v.fields;
  const fields = (link: string): ComposeFields => ({ title, church, location, jobType, pay, applyBy, link });
  const tagged = (source: string) => fields(applyLink(v.origin, v.roleId, source));

  const piece = (key: PostPiece, written: string | null, fallback: string): PieceView => {
    const edit = v.edits[key];
    if (edit) return { text: edit.text, written: false, edited: true, stale: edit.hash !== v.hash };
    return { text: written ?? fallback, written: written !== null, edited: false, stale: false };
  };
  /** The current run's words for a piece, or null when it has none. */
  const ai = (key: WrittenPiece) => (current?.missing?.includes(key) ? null : current);
  const kit = ai("kit");
  const summary = ai("summary")?.summary ?? null;
  const facebook = ai("facebook");
  const instagram = ai("instagram");
  const linkedin = ai("linkedin");
  const email = ai("email");
  const bulletin = ai("bulletin");
  const short = (key: ShortPostKey) => shortPost(key, v.fields, v.origin, v.roleId);

  const extra = v.written?.extra ?? null;
  return {
    kit: piece("kit", kit && kitMarkdown(kit, howToApply(fields(`${base}/jobs/${v.roleId}`))), v.description),
    summary: summary !== null || v.edits.summary ? piece("summary", summary, "") : null,
    titleSuggestion: kit?.titleSuggestion && kit.titleSuggestion.toLowerCase() !== v.fields.title.toLowerCase() ? kit.titleSuggestion : null,
    facebook: piece("facebook", facebook && composeFacebook(facebook.facebook, facebook.facebookAsk, tagged("facebook")), short("facebook")),
    instagram: piece("instagram", instagram && composeInstagram(instagram.instagram, instagram.instagramAsk, fields(listingsAddress(v.origin))), short("instagram")),
    linkedin: piece("linkedin", linkedin && composeLinkedin(linkedin.linkedin, linkedin.linkedinAsk, tagged("linkedin")), short("linkedin")),
    email: piece("email", email && composeEmail(email.emailSubject, email.email, email.emailAsk, tagged("email")), short("email")),
    bulletin: piece("bulletin", bulletin && composeBulletin(bulletin.bulletin, fields(`${base}/jobs?source=bulletin`)), short("bulletin")),
    extra: extra
      ? {
          request: extra.request,
          ...piece("extra", composeExtra(extra.text, tagged("social")), ""),
          stale: (v.edits.extra ?? extra).hash !== v.hash,
        }
      : null,
  };
}
