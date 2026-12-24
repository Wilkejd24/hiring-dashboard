import { Church, Globe, Mail, Mic, Monitor, Printer, Share2 } from "@/app/ui/icons";
import type { PlaceIcon } from "@/src/communications/model";

const ICON = { mic: Mic, mail: Mail, monitor: Monitor, share: Share2, globe: Globe, church: Church, printer: Printer } as const;

export function PlaceGlyph({ icon, size = 18, className }: { icon: PlaceIcon; size?: number; className?: string }) {
  const Icon = ICON[icon] ?? Globe;
  return <Icon size={size} className={className} />;
}
