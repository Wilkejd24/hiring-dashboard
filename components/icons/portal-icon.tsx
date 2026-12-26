import type { PortalIcon } from "@/data/core/portal-model";
import { BookOpen, BriefcaseBusiness, Calendar, Church, Folder, KeyRound, Link, Mail, Megaphone, Palette, PencilRuler, Receipt, ShieldCheck, Wallet, type IconProps } from "./icons";

const ICONS: Record<PortalIcon, React.ComponentType<IconProps>> = {
  link: Link,
  megaphone: Megaphone,
  receipt: Receipt,
  book: BookOpen,
  shield: ShieldCheck,
  palette: Palette,
  wallet: Wallet,
  key: KeyRound,
  church: Church,
  design: PencilRuler,
  mail: Mail,
  calendar: Calendar,
  folder: Folder,
  briefcase: BriefcaseBusiness,
};

/** The icon an admin picked for a portal link. An unknown value draws the plain link icon. */
export function PortalGlyph({ icon, size }: { icon: PortalIcon; size?: number }) {
  const Icon = ICONS[icon] ?? Link;
  return <Icon size={size} />;
}
