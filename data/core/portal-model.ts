/**
 * Story 19.3: what a link and the notice on the portal home may hold. Pure, so the Settings form, Home and the server
 * share one set of rules.
 */
import * as z from "zod";

/** Where a link shows on Home. */
export const portalPlaces = ["button", "guide", "tool"] as const;
export type PortalPlace = (typeof portalPlaces)[number];

export const PORTAL_PLACE_LABELS: Record<PortalPlace, string> = {
  button: "Big buttons",
  guide: "Guides and files",
  tool: "Everyday tools",
};

/** The small set of icons an admin picks from, with the name the form shows. */
export const portalIcons = ["link", "megaphone", "receipt", "book", "shield", "palette", "wallet", "key", "church", "design", "mail", "calendar", "folder", "briefcase"] as const;
export type PortalIcon = (typeof portalIcons)[number];

export const PORTAL_ICON_LABELS: Record<PortalIcon, string> = {
  link: "Link",
  megaphone: "Megaphone",
  receipt: "Receipt",
  book: "Book",
  shield: "Shield",
  palette: "Palette",
  wallet: "Wallet",
  key: "Key",
  church: "Church",
  design: "Pencil and ruler",
  mail: "Mail",
  calendar: "Calendar",
  folder: "Folder",
  briefcase: "Briefcase",
};

export const PORTAL_NAME_MAX = 60;
export const PORTAL_LINE_MAX = 120;
export const PORTAL_URL_MAX = 2000;
export const NOTICE_TITLE_MAX = 80;
export const NOTICE_LINE_MAX = 200;

export const HTTPS_ONLY = "Enter a web address that starts with https://";

/**
 * The address as it is saved and drawn, or null when it may be neither: only `https://`, and no name or password
 * written into the address itself. Checked when saving and again when Home draws it.
 */
export function httpsAddress(value: string): string | null {
  const text = value.trim();
  if (!/^https:\/\//i.test(text)) return null;
  try {
    const url = new URL(text);
    if (url.protocol !== "https:" || !url.hostname || url.username || url.password) return null;
    return url.href.length <= PORTAL_URL_MAX ? url.href : null;
  } catch {
    return null;
  }
}

const optionalLine = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use ${max} characters or fewer.`)
    .transform((v) => v || null);

export const portalLinkSchema = z.object({
  place: z.enum(portalPlaces, "Choose where it shows."),
  name: z.string().trim().min(1, "Enter a name.").max(PORTAL_NAME_MAX, `Use ${PORTAL_NAME_MAX} characters or fewer.`),
  line: optionalLine(PORTAL_LINE_MAX),
  url: z.string().transform((value, ctx) => {
    const address = httpsAddress(value);
    if (address) return address;
    ctx.addIssue({ code: "custom", message: HTTPS_ONLY });
    return z.NEVER;
  }),
  icon: z.enum(portalIcons, "Choose an icon."),
});
export type PortalLinkInput = z.output<typeof portalLinkSchema>;

export const portalNoticeSchema = z.object({
  title: z.string().trim().min(1, "Enter a title.").max(NOTICE_TITLE_MAX, `Use ${NOTICE_TITLE_MAX} characters or fewer.`),
  line: optionalLine(NOTICE_LINE_MAX),
  lastDay: z
    .union([z.literal(""), z.iso.date("Enter a date.")])
    .transform((v) => v || null),
});
export type PortalNoticeInput = z.output<typeof portalNoticeSchema>;

export type PortalLinkItem = { id: string; place: PortalPlace; name: string; line: string | null; url: string; icon: PortalIcon };
export type PortalNotice = { title: string; line: string | null; lastDay: string | null };
