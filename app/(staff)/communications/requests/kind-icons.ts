import { CalendarDays, ClipboardCheck, Ellipsis, Globe, Megaphone, Palette, Printer, Video } from "@/components/icons/icons";
import type { Kind } from "@/data/communications/kinds";

/** Story 22.16: each kind's icon. */
export const KIND_ICON: Record<Kind["icon"], typeof Video> = {
  palette: Palette,
  megaphone: Megaphone,
  "clipboard-check": ClipboardCheck,
  video: Video,
  printer: Printer,
  globe: Globe,
  "calendar-days": CalendarDays,
  ellipsis: Ellipsis,
};
